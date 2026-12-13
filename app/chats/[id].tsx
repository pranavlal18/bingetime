import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { useAuth } from '@/contexts/AuthContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import {
  MessageBubble,
  flattenMessagePages,
} from '@/components/chat/MessageBubble'
import { ChatComposer } from '@/components/chat/ChatComposer'
import { MessageActionSheet } from '@/components/chat/MessageActionSheet'
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap'
import { useTypingIndicator } from '@/hooks/useTypingIndicator'
import { setActiveConversationId } from '@/hooks/useFriendRealtimeAlerts'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import { useFriendships, useMyProfile } from '@/lib/queries/friends'
import {
  useAddShowClubMember,
  useChatThreads,
  useClubMemberProgress,
  useDeleteThreadMessage,
  useEditThreadMessage,
  useLeaveOrDeleteClub,
  useMarkThreadRead,
  useSendThreadMessage,
  useSetThreadMuted,
  useThreadMessages,
  useToggleThreadReaction,
} from '@/lib/queries/chats'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import type { ChatMediaAttachment, ChatMessageView } from '@/types'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const threadId = id ?? ''
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()

  const { data: myProfile } = useMyProfile()
  const { data: threads = [] } = useChatThreads()
  const thread = threads.find((t) => t.id === threadId) ?? null
  const isClub = thread?.kind === 'club'
  const isOwner = !!user?.id && thread?.created_by === user.id

  const {
    data: msgPages,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch: refetchMessages,
  } = useThreadMessages(threadId)

  const { data: clubProgress = [], refetch: refetchProgress } = useClubMemberProgress(
    threadId,
    Boolean(isClub)
  )
  const { data: friendships = [] } = useFriendships()

  const sendMessage = useSendThreadMessage()
  const editMessage = useEditThreadMessage()
  const deleteMessage = useDeleteThreadMessage()
  const toggleReaction = useToggleThreadReaction()
  const markRead = useMarkThreadRead()
  const setMuted = useSetThreadMuted()
  const addClubMember = useAddShowClubMember()
  const leaveOrDelete = useLeaveOrDeleteClub()

  const { keyboardOpen, animatedPaddingStyle, onLayout } = useKeyboardOverlap(true)
  const { typingLabel, notifyTyping } = useTypingIndicator(
    threadId ? `thread:${threadId}` : null,
    user?.id ?? null,
    myProfile?.username ?? null
  )

  const scrollRef = useRef<ScrollView>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [replyingTo, setReplyingTo] = useState<ChatMessageView | null>(null)
  const [editingMsg, setEditingMsg] = useState<ChatMessageView | null>(null)
  const [actionTarget, setActionTarget] = useState<ChatMessageView | null>(null)
  const [showInvite, setShowInvite] = useState(false)

  const messages = useMemo(() => flattenMessagePages(msgPages?.pages), [msgPages?.pages])
  const messageMap = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])

  useEffect(() => {
    if (!threadId) return
    setActiveConversationId(threadId)
    markRead.mutate(threadId)
    return () => {
      setActiveConversationId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId])

  useEffect(() => {
    if (threadId && messages.length > 0) {
      markRead.mutate(threadId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, messages.length])

  useEffect(() => {
    if (keyboardOpen) {
      const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100)
      return () => clearTimeout(t)
    }
  }, [keyboardOpen])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([
      refetchMessages(),
      isClub ? refetchProgress() : Promise.resolve(),
    ])
    setRefreshing(false)
  }, [refetchMessages, refetchProgress, isClub])

  const existingMemberIds = new Set(clubProgress.map((m) => m.user_id))
  const invitableFriends = friendships.filter(
    (f) => f.direction === 'accepted' && !existingMemberIds.has(f.friend.id)
  )

  const headerTitle = isClub
    ? thread?.title || 'Show Club'
    : thread?.partner?.display_name ||
      (thread?.partner?.username ? `@${thread.partner.username}` : 'Direct Chat')

  const handleSend = async (payload: {
    body: string
    replyToId: string | null
    isSpoiler: boolean
    spoilerSeason: number | null
    spoilerEpisode: number | null
    attachment: ChatMediaAttachment | null
  }) => {
    try {
      await sendMessage.mutateAsync({
        threadId,
        body: payload.body,
        replyToId: payload.replyToId,
        isSpoiler: payload.isSpoiler,
        spoilerSeason: payload.spoilerSeason,
        spoilerEpisode: payload.spoilerEpisode,
        attachment: payload.attachment,
      })
      hapticSuccess()
      setReplyingTo(null)
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 90)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not send message',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  const handleSaveEdit = async (messageId: string, newBody: string) => {
    try {
      await editMessage.mutateAsync({ threadId, messageId, body: newBody })
      hapticSuccess()
      setEditingMsg(null)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not update message',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  const handleDelete = (msg: ChatMessageView) => {
    Alert.alert('Delete message', 'Remove this message for everyone?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteMessage.mutate({ threadId, messageId: msg.id }),
      },
    ])
  }

  const handleClubAction = () => {
    if (!thread || !isClub) return
    Alert.alert(
      isOwner ? 'Delete Show Club' : 'Leave Show Club',
      isOwner
        ? `Delete "${headerTitle}" and all its messages for everyone?`
        : `Leave "${headerTitle}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isOwner ? 'Delete' : 'Leave',
          style: 'destructive',
          onPress: async () => {
            try {
              await leaveOrDelete.mutateAsync({ threadId, isOwner })
              router.back()
            } catch (err) {
              Toast.show({
                type: 'error',
                text1: 'Action failed',
                text2: err instanceof Error ? err.message : 'Try again.',
              })
            }
          },
        },
      ]
    )
  }

  return (
    <Animated.View
      onLayout={onLayout}
      style={[styles.container, { backgroundColor: wallpaperActive ? 'transparent' : colors.background }, animatedPaddingStyle]}
    >
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>

        <Pressable
          style={{ flex: 1 }}
          onPress={() => {
            hapticLight()
            if (isClub && thread?.tmdb_id) {
              prefetchTitleDetails('tv', thread.tmdb_id, queryClient)
              router.push({
                pathname: '/show/[id]',
                params: {
                  id: String(thread.tmdb_id),
                  title: thread.title ?? '',
                  poster: thread.poster_path ?? '',
                },
              } as any)
            } else if (thread?.partner?.id) {
              router.push(`/friends/${thread.partner.id}` as any)
            }
          }}
        >
          <Text style={[styles.headerTitle, { color: colors.onSurface }]} numberOfLines={1}>
            {headerTitle}
          </Text>
          {isClub ? (
            <Text style={[styles.headerSub, { color: colors.primary }]} numberOfLines={1}>
              Spoiler-Safe Show Club · Tap to open show
            </Text>
          ) : thread?.partner?.username ? (
            <Text style={[styles.headerSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              @{thread.partner.username}
            </Text>
          ) : null}
        </Pressable>

        {thread && (
          <Pressable
            onPress={() => {
              hapticLight()
              setMuted.mutate({ threadId, muted: !thread.muted })
            }}
            hitSlop={8}
          >
            <Ionicons
              name={thread.muted ? 'notifications-off-outline' : 'notifications-outline'}
              size={20}
              color={thread.muted ? colors.outline : colors.onSurfaceVariant}
            />
          </Pressable>
        )}

        {isClub && isOwner && (
          <Pressable onPress={() => setShowInvite(true)} hitSlop={8}>
            <Ionicons name="person-add-outline" size={20} color={colors.primary} />
          </Pressable>
        )}

        {isClub && (
          <Pressable onPress={handleClubAction} hitSlop={8}>
            <Ionicons
              name={isOwner ? 'trash-outline' : 'exit-outline'}
              size={20}
              color={colors.error}
            />
          </Pressable>
        )}
      </View>

      {/* Club Member Progress Strip */}
      {isClub && clubProgress.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.progressStrip}
          style={{ flexGrow: 0 }}
        >
          {clubProgress.map((m) => {
            const label =
              m.max_season && m.max_episode
                ? `S${String(m.max_season).padStart(2, '0')}E${String(m.max_episode).padStart(2, '0')}`
                : `${m.episodes_seen} eps`
            return (
              <View
                key={m.user_id}
                style={[styles.progressChip, { backgroundColor: colors.surfaceContainer }]}
              >
                <Text style={[styles.progressUser, { color: colors.onSurface }]}>
                  @{m.username}
                </Text>
                <Text style={[styles.progressBadge, { color: colors.primary }]}>{label}</Text>
              </View>
            )
          })}
        </ScrollView>
      )}

      {/* Messages */}
      {isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40, flex: 1 }} />
      ) : (
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 20, gap: 10, flexGrow: 1 }}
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
          {hasNextPage && (
            <Pressable
              onPress={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              style={[styles.loadOlderBtn, { backgroundColor: colors.surfaceContainer }]}
            >
              <Text style={[styles.loadOlderText, { color: colors.primary }]}>
                {isFetchingNextPage ? 'Loading...' : 'Load older messages'}
              </Text>
            </Pressable>
          )}

          {messages.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons
                name={isClub ? 'lock-closed-outline' : 'chatbubbles-outline'}
                size={40}
                color={colors.outlineVariant}
              />
              <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
                {isClub ? 'Spoiler-safe club ready' : 'Start the conversation'}
              </Text>
              <Text style={[styles.emptySub, { color: colors.onSurfaceVariant }]}>
                {isClub
                  ? 'Tap the lock icon below to gate a message to a specific episode so nobody ahead spoils friends catching up.'
                  : 'Send a note or tap + to share a movie or show card.'}
              </Text>
            </View>
          ) : (
            messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                currentUserId={user?.id ?? null}
                repliedMessage={msg.reply_to_id ? messageMap.get(msg.reply_to_id) : null}
                onLongPress={setActionTarget}
                onToggleReaction={(messageId, emoji) =>
                  toggleReaction.mutate({ threadId, messageId, emoji })
                }
              />
            ))
          )}
        </ScrollView>
      )}

      {/* Pinned Composer */}
      <ChatComposer
        placeholder={isClub ? 'Discuss the show (lock spoilers with 🔒)...' : 'Message...'}
        keyboardOpen={keyboardOpen}
        isPending={sendMessage.isPending || editMessage.isPending}
        typingLabel={typingLabel}
        replyingTo={replyingTo}
        editingMessage={editingMsg}
        showEpisodeLockOption={Boolean(isClub)}
        onCancelReplyOrEdit={() => {
          setReplyingTo(null)
          setEditingMsg(null)
        }}
        onTyping={notifyTyping}
        onFocusInput={() =>
          setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 140)
        }
        onSend={handleSend}
        onSaveEdit={handleSaveEdit}
      />

      <MessageActionSheet
        message={actionTarget}
        currentUserId={user?.id ?? null}
        canModerate={isClub && isOwner}
        onClose={() => setActionTarget(null)}
        onReact={(messageId, emoji) => toggleReaction.mutate({ threadId, messageId, emoji })}
        onReply={(m) => {
          setEditingMsg(null)
          setReplyingTo(m)
        }}
        onEdit={(m) => {
          setReplyingTo(null)
          setEditingMsg(m)
        }}
        onDelete={handleDelete}
      />

      {/* Invite Friends to Show Club */}
      <OverlaySheet visible={showInvite} onClose={() => setShowInvite(false)} maxHeight="75%">
        <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>
          Invite friend to club
        </Text>
        <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
          {invitableFriends.length === 0 ? (
            <Text style={{ color: colors.onSurfaceVariant, paddingVertical: 18 }}>
              All of your accepted friends are already in this club.
            </Text>
          ) : (
            invitableFriends.map((f) => (
              <Pressable
                key={f.id}
                onPress={async () => {
                  hapticSuccess()
                  try {
                    await addClubMember.mutateAsync({ threadId, userId: f.friend.id })
                    Toast.show({ type: 'success', text1: `Added @${f.friend.username}` })
                    setShowInvite(false)
                  } catch (err) {
                    Toast.show({
                      type: 'error',
                      text1: 'Could not add member',
                      text2: err instanceof Error ? err.message : 'Try again.',
                    })
                  }
                }}
                style={styles.inviteRow}
              >
                <Text style={[styles.inviteName, { color: colors.onSurface }]}>
                  {f.friend.display_name || f.friend.username}{' '}
                  <Text style={{ color: colors.onSurfaceVariant }}>@{f.friend.username}</Text>
                </Text>
                <Ionicons name="add-circle" size={22} color={colors.primary} />
              </Pressable>
            ))
          )}
        </ScrollView>
      </OverlaySheet>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 10,
    gap: 12,
  },
  headerTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  headerSub: { fontFamily: 'Inter', fontSize: 12, marginTop: 1 },
  progressStrip: {
    paddingHorizontal: 18,
    paddingBottom: 10,
    gap: 8,
  },
  progressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  progressUser: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600' },
  progressBadge: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700' },
  loadOlderBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    marginBottom: 4,
  },
  loadOlderText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700' },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700', marginTop: 4 },
  emptySub: { fontFamily: 'Inter', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  sheetTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  inviteName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
})
