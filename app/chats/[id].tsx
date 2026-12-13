import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { FlashList, type FlashListRef } from '@shopify/flash-list'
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
  buildChatListItems,
  flattenMessagePages,
  type ChatListItem,
} from '@/components/chat/MessageBubble'
import { ChatComposer } from '@/components/chat/ChatComposer'
import { MessageActionSheet } from '@/components/chat/MessageActionSheet'
import { UserAvatar } from '@/components/UserAvatar'
import { Image } from 'expo-image'
import { getImageUrl } from '@/lib/tmdb'
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap'
import { useTypingIndicator } from '@/hooks/useTypingIndicator'
import { setActiveConversationId } from '@/hooks/useFriendRealtimeAlerts'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import { useFriendships, useMyProfile } from '@/lib/queries/friends'
import {
  removeOptimisticThreadMessage,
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
import type { ChatStickerRef } from '@/lib/stickers'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

interface SendPayload {
  body: string
  replyToId: string | null
  isSpoiler: boolean
  spoilerSeason: number | null
  spoilerEpisode: number | null
  attachment: ChatMediaAttachment | null
  sticker: ChatStickerRef | null
}

/**
 * Isolates useTypingIndicator subscriptions so typing broadcasts never
 * re-render ChatThreadScreen or its FlashList.
 */
const ThreadComposerDock = memo(function ThreadComposerDock({
  threadId,
  userId,
  username,
  placeholder,
  keyboardOpen,
  isPending,
  replyingTo,
  editingMessage,
  showEpisodeLockOption,
  onCancelReplyOrEdit,
  onFocusInput,
  onSend,
  onSaveEdit,
}: {
  threadId: string
  userId: string | null
  username: string | null
  placeholder: string
  keyboardOpen: boolean
  isPending: boolean
  replyingTo: ChatMessageView | null
  editingMessage: ChatMessageView | null
  showEpisodeLockOption: boolean
  onCancelReplyOrEdit: () => void
  onFocusInput: () => void
  onSend: (payload: SendPayload) => Promise<void>
  onSaveEdit: (messageId: string, newBody: string) => Promise<void>
}) {
  const { typingLabel, notifyTyping } = useTypingIndicator(
    threadId ? `thread:${threadId}` : null,
    userId,
    username,
  )

  return (
    <ChatComposer
      placeholder={placeholder}
      keyboardOpen={keyboardOpen}
      isPending={isPending}
      typingLabel={typingLabel}
      replyingTo={replyingTo}
      editingMessage={editingMessage}
      showEpisodeLockOption={showEpisodeLockOption}
      onCancelReplyOrEdit={onCancelReplyOrEdit}
      onTyping={notifyTyping}
      onFocusInput={onFocusInput}
      onSend={onSend}
      onSaveEdit={onSaveEdit}
    />
  )
})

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

  const listRef = useRef<FlashListRef<ChatListItem>>(null)
  const isNearBottomRef = useRef(true)
  const lastReadIncomingIdRef = useRef<string | null>(null)
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryPayloadsRef = useRef<Map<string, SendPayload>>(new Map())

  const [refreshing, setRefreshing] = useState(false)
  const [showScrollBottom, setShowScrollBottom] = useState(false)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [replyingTo, setReplyingTo] = useState<ChatMessageView | null>(null)
  const [editingMsg, setEditingMsg] = useState<ChatMessageView | null>(null)
  const [actionTarget, setActionTarget] = useState<ChatMessageView | null>(null)
  const [showInvite, setShowInvite] = useState(false)

  const messages = useMemo(() => flattenMessagePages(msgPages?.pages), [msgPages?.pages])
  const messageMap = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])
  const listItems = useMemo(() => buildChatListItems(messages), [messages])

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!threadId) return
    setActiveConversationId(threadId)
    if ((thread?.unread_count ?? 1) > 0) {
      markRead.mutate(threadId)
    }
    return () => {
      setActiveConversationId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId])

  useEffect(() => {
    if (!threadId || messages.length === 0) return
    const latest = messages[messages.length - 1]
    if (
      latest &&
      latest.sender_id !== user?.id &&
      !latest.clientStatus &&
      latest.id !== lastReadIncomingIdRef.current
    ) {
      lastReadIncomingIdRef.current = latest.id
      markRead.mutate(threadId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, messages, user?.id])

  const scrollToBottom = useCallback((animated = true) => {
    listRef.current?.scrollToEnd({ animated })
  }, [])

  useEffect(() => {
    if (keyboardOpen && isNearBottomRef.current) {
      const t = setTimeout(() => scrollToBottom(true), 80)
      return () => clearTimeout(t)
    }
  }, [keyboardOpen, scrollToBottom])

  const handleListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent
    const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y
    const nearBottom = distanceFromBottom < 140
    isNearBottomRef.current = nearBottom
    const shouldShowPill = distanceFromBottom > 200
    setShowScrollBottom((prev) => (prev === shouldShowPill ? prev : shouldShowPill))
  }, [])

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

  const dispatchSend = useCallback(
    async (payload: SendPayload, clientId: string, replyCtx?: ChatMessageView | null) => {
      retryPayloadsRef.current.set(clientId, payload)
      try {
        await sendMessage.mutateAsync({
          threadId,
          body: payload.body,
          clientId,
          replyToId: payload.replyToId,
          replySenderUsername: replyCtx?.sender_username ?? replyCtx?.sender_display_name ?? null,
          replyBody: replyCtx
            ? replyCtx.spoiler_locked || replyCtx.is_spoiler
              ? '🔒 Spoiler message'
              : replyCtx.body || replyCtx.media_title || replyCtx.sticker_name || null
            : null,
          isSpoiler: payload.isSpoiler,
          spoilerSeason: payload.spoilerSeason,
          spoilerEpisode: payload.spoilerEpisode,
          attachment: payload.attachment,
          sticker: payload.sticker ?? null,
        })
        retryPayloadsRef.current.delete(clientId)
      } catch (err) {
        Toast.show({
          type: 'error',
          text1: 'Message failed to send',
          text2: err instanceof Error ? err.message : 'Tap retry on the message.',
        })
      }
    },
    [sendMessage, threadId],
  )

  const handleSend = useCallback(
    async (payload: SendPayload) => {
      const clientId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const replyCtx = replyingTo
      setReplyingTo(null)
      hapticLight()
      requestAnimationFrame(() => scrollToBottom(true))
      await dispatchSend(payload, clientId, replyCtx)
    },
    [replyingTo, scrollToBottom, dispatchSend],
  )

  const handleRetryFailed = useCallback(
    (msg: ChatMessageView) => {
      const key = msg.clientId ?? msg.id
      const saved = retryPayloadsRef.current.get(key)
      const payload: SendPayload = saved ?? {
        body: msg.body,
        replyToId: msg.reply_to_id,
        isSpoiler: msg.is_spoiler,
        spoilerSeason: msg.spoiler_season ?? null,
        spoilerEpisode: msg.spoiler_episode ?? null,
        attachment:
          msg.tmdb_id && msg.media_type && msg.media_title
            ? {
                media_type: msg.media_type,
                tmdb_id: msg.tmdb_id,
                season_number: msg.season_number,
                episode_number: msg.episode_number,
                media_title: msg.media_title,
                media_poster_path: msg.media_poster_path,
              }
            : null,
        sticker: msg.sticker_slug
          ? { slug: msg.sticker_slug, name: msg.sticker_name ?? msg.sticker_slug }
          : null,
      }
      void dispatchSend(payload, key)
    },
    [dispatchSend],
  )

  const handleDismissFailed = useCallback(
    (msg: ChatMessageView) => {
      const key = msg.clientId ?? msg.id
      retryPayloadsRef.current.delete(key)
      removeOptimisticThreadMessage(queryClient, threadId, key)
    },
    [queryClient, threadId],
  )

  const handleSwipeReply = useCallback((msg: ChatMessageView) => {
    setEditingMsg(null)
    setReplyingTo(msg)
  }, [])

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      toggleReaction.mutate({ threadId, messageId, emoji })
    },
    [toggleReaction, threadId],
  )

  const handlePressReplyQuote = useCallback(
    (targetMessageId: string) => {
      const index = listItems.findIndex(
        (item) =>
          item.type === 'message' &&
          (item.message.id === targetMessageId || item.message.clientId === targetMessageId),
      )
      if (index < 0) {
        Toast.show({
          type: 'info',
          text1: 'Message is further up in history',
          text2: 'Scroll up to load older messages.',
        })
        return
      }
      listRef.current
        ?.scrollToIndex({ index, animated: true, viewPosition: 0.45 })
        .catch(() => {})
      setHighlightedId(targetMessageId)
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = setTimeout(() => setHighlightedId(null), 1150)
    },
    [listItems],
  )

  const handleSaveEdit = useCallback(
    async (messageId: string, newBody: string) => {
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
    },
    [editMessage, threadId],
  )

  const handleDelete = useCallback(
    (msg: ChatMessageView) => {
      Alert.alert('Delete message', 'Remove this message for everyone?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMessage.mutate({ threadId, messageId: msg.id }),
        },
      ])
    },
    [deleteMessage, threadId],
  )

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

        {isClub ? (
          thread?.poster_path ? (
            <Image
              source={{ uri: getImageUrl(thread.poster_path, 'w185')! }}
              style={{ width: 36, height: 36, borderRadius: 18 }}
              contentFit="cover"
            />
          ) : (
            <UserAvatar size={36} name={headerTitle} />
          )
        ) : (
          <UserAvatar
            size={36}
            customUrl={thread?.partner?.avatar_url_thumb ?? thread?.partner?.avatar_url}
            autoUrl={thread?.partner?.auto_avatar_url}
            name={headerTitle}
          />
        )}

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
      ) : listItems.length === 0 ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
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
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <FlashList
            ref={listRef}
            data={listItems}
            keyExtractor={(item) => item.id}
            getItemType={(item) => item.type}
            maintainVisibleContentPosition={{
              startRenderingFromBottom: true,
              autoscrollToBottomThreshold: 140,
              animateAutoScrollToBottom: true,
            }}
            onStartReached={() => {
              if (hasNextPage && !isFetchingNextPage) {
                fetchNextPage()
              }
            }}
            onStartReachedThreshold={0.25}
            onScroll={handleListScroll}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
            ListHeaderComponent={
              isFetchingNextPage ? (
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                  style={{ marginVertical: 10 }}
                />
              ) : hasNextPage ? (
                <Pressable
                  onPress={() => fetchNextPage()}
                  style={[styles.loadOlderBtn, { backgroundColor: colors.surfaceContainer }]}
                >
                  <Text style={[styles.loadOlderText, { color: colors.primary }]}>
                    Load older messages
                  </Text>
                </Pressable>
              ) : null
            }
            renderItem={({ item }) => {
              if (item.type === 'date') {
                return (
                  <View style={styles.dateDividerWrap}>
                    <View
                      style={[styles.dateDividerPill, { backgroundColor: colors.surfaceContainer }]}
                    >
                      <Text style={[styles.dateDividerText, { color: colors.onSurfaceVariant }]}>
                        {item.label}
                      </Text>
                    </View>
                  </View>
                )
              }
              const msg = item.message
              return (
                <MessageBubble
                  message={msg}
                  currentUserId={user?.id ?? null}
                  repliedMessage={msg.reply_to_id ? messageMap.get(msg.reply_to_id) : null}
                  showAuthorHeader={item.showAuthorHeader}
                  isFirstInGroup={item.isFirstInGroup}
                  isLastInGroup={item.isLastInGroup}
                  highlighted={
                    highlightedId !== null &&
                    (msg.id === highlightedId || msg.clientId === highlightedId)
                  }
                  onLongPress={setActionTarget}
                  onToggleReaction={handleToggleReaction}
                  onSwipeReply={handleSwipeReply}
                  onPressReplyQuote={handlePressReplyQuote}
                  onRetryFailed={handleRetryFailed}
                  onDismissFailed={handleDismissFailed}
                />
              )
            }}
          />

          {showScrollBottom && (
            <Pressable
              onPress={() => {
                hapticLight()
                scrollToBottom(true)
              }}
              accessibilityLabel="Jump to latest messages"
              style={[
                styles.scrollBottomBtn,
                {
                  backgroundColor: colors.surfaceContainerHighest,
                  borderColor: 'rgba(208, 188, 255, 0.35)',
                },
              ]}
            >
              <Ionicons name="chevron-down" size={20} color={colors.primary} />
            </Pressable>
          )}
        </View>
      )}

      {/* Pinned Composer (isolated typing indicator state) */}
      <ThreadComposerDock
        threadId={threadId}
        userId={user?.id ?? null}
        username={myProfile?.username ?? null}
        placeholder={isClub ? 'Discuss the show (lock spoilers with 🔒)...' : 'Message...'}
        keyboardOpen={keyboardOpen}
        isPending={editMessage.isPending}
        replyingTo={replyingTo}
        editingMessage={editingMsg}
        showEpisodeLockOption={Boolean(isClub)}
        onCancelReplyOrEdit={() => {
          setReplyingTo(null)
          setEditingMsg(null)
        }}
        onFocusInput={() => {
          if (isNearBottomRef.current) {
            setTimeout(() => scrollToBottom(true), 120)
          }
        }}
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
  headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  headerSub: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 1 },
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
  progressUser: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  progressBadge: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  loadOlderBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    marginBottom: 8,
  },
  loadOlderText: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  dateDividerWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dateDividerPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dateDividerText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  scrollBottomBtn: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, marginTop: 4 },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, marginBottom: 8 },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  inviteName: { fontFamily: 'Inter_600SemiBold', fontSize: 15 },
})
