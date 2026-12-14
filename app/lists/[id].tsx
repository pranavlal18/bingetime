import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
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
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { MessageBubble, buildChatListItems, flattenMessagePages } from '@/components/chat/MessageBubble'
import { ChatComposer } from '@/components/chat/ChatComposer'
import { MessageActionSheet } from '@/components/chat/MessageActionSheet'
import { useAuth } from '@/contexts/AuthContext'
import { getImageUrl } from '@/lib/tmdb'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import { useFriendships, useMyProfile } from '@/lib/queries/friends'
import {
  useAddSharedListMember,
  useDeleteSharedList,
  useDeleteSharedListMessage,
  useEditSharedListMessage,
  useMarkSharedListRead,
  useRemoveSharedListItem,
  useSendSharedListMessage,
  useSharedListDetail,
  useSharedListMessages,
  useToggleSharedListMessageReaction,
  useToggleSharedListVote,
} from '@/lib/queries/sharedLists'
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap'
import { useTypingIndicator } from '@/hooks/useTypingIndicator'
import { setActiveConversationId } from '@/hooks/useFriendRealtimeAlerts'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import type { ChatMediaAttachment, ChatMessageView } from '@/types'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function SharedListDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()

  const { data: myProfile } = useMyProfile()
  const { data, isLoading, refetch: refetchDetail } = useSharedListDetail(id ?? '')
  const {
    data: msgPages,
    isLoading: messagesLoading,
    isError: messagesError,
    error: messagesErrorObj,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch: refetchMessages,
  } = useSharedListMessages(id ?? '')
  const [refreshing, setRefreshing] = useState(false)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([refetchDetail(), refetchMessages()])
    setRefreshing(false)
  }, [refetchDetail, refetchMessages])
  const { data: friendships } = useFriendships()
  const addMember = useAddSharedListMember()
  const toggleVote = useToggleSharedListVote()
  const removeItem = useRemoveSharedListItem()
  const deleteList = useDeleteSharedList()
  const sendMessage = useSendSharedListMessage()
  const editMessage = useEditSharedListMessage()
  const toggleReaction = useToggleSharedListMessageReaction()
  const markRead = useMarkSharedListRead()
  const deleteMessage = useDeleteSharedListMessage()

  const [showInvite, setShowInvite] = useState(false)
  const [replyingTo, setReplyingTo] = useState<ChatMessageView | null>(null)
  const [editingMsg, setEditingMsg] = useState<ChatMessageView | null>(null)
  const [actionTarget, setActionTarget] = useState<ChatMessageView | null>(null)
  const { keyboardOpen, animatedPaddingStyle, onLayout } = useKeyboardOverlap(true)
  const { typingLabel, notifyTyping } = useTypingIndicator(
    id ? `list:${id}` : null,
    user?.id ?? null,
    myProfile?.username ?? null
  )
  const scrollRef = useRef<ScrollView>(null)

  const messages = useMemo(() => flattenMessagePages(msgPages?.pages), [msgPages?.pages])
  const messageMap = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])

  useEffect(() => {
    if (!id) return
    setActiveConversationId(id)
    markRead.mutate(id)
    return () => setActiveConversationId(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (id && messages.length > 0) {
      markRead.mutate(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, messages.length])

  useEffect(() => {
    if (keyboardOpen) {
      const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100)
      return () => clearTimeout(t)
    }
  }, [keyboardOpen])

  const handleSendMessage = async (payload: {
    body: string
    replyToId: string | null
    isSpoiler: boolean
    attachment: ChatMediaAttachment | null
  }) => {
    if (!id) return
    try {
      await sendMessage.mutateAsync({
        listId: id,
        body: payload.body,
        replyToId: payload.replyToId,
        isSpoiler: payload.isSpoiler,
        attachment: payload.attachment,
      })
      hapticSuccess()
      setReplyingTo(null)
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not send message',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  const handleSaveEdit = async (messageId: string, newBody: string) => {
    if (!id) return
    try {
      await editMessage.mutateAsync({ listId: id, messageId, body: newBody })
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

  const handleDeleteMessage = (msg: ChatMessageView) => {
    if (!id) return
    Alert.alert('Delete message', 'Remove this message from the discussion?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          hapticLight()
          deleteMessage.mutate({ listId: id, messageId: msg.id })
        },
      },
    ])
  }

  const list = data?.list
  const members = data?.members ?? []
  const items = data?.items ?? []
  const isOwner = !!user?.id && list?.owner_id === user.id

  const existingMemberIds = new Set(members.map((m) => m.user_id))
  const invitableFriends = (friendships ?? []).filter(
    (f) => f.direction === 'accepted' && !existingMemberIds.has(f.friend.id)
  )

  const handlePickRandom = () => {
    if (items.length === 0) return
    hapticSuccess()
    // Weight toward top-voted items or pick cleanly at random
    const maxVotes = items[0]?.votes.length ?? 0
    const topPool = items.filter((i) => i.votes.length === maxVotes)
    const pool = topPool.length > 0 ? topPool : items
    const winner = pool[Math.floor(Math.random() * pool.length)]
    Alert.alert(
      "Tonight's Pick",
      `${winner.title} (${winner.votes.length} vote${winner.votes.length !== 1 ? 's' : ''})`,
      [
        { text: 'OK', style: 'cancel' },
        {
          text: 'Open',
          onPress: () => {
            if (!winner.tmdb_id) return
            prefetchTitleDetails(
              winner.media_type === 'show' ? 'tv' : 'movie',
              winner.tmdb_id,
              queryClient
            )
            router.push({
              pathname: winner.media_type === 'show' ? '/show/[id]' : '/movie/[id]',
              params: {
                id: String(winner.tmdb_id),
                title: winner.title,
                poster: winner.poster_path ?? '',
              },
            } as any)
          },
        },
      ]
    )
  }

  const handleDeleteList = () => {
    if (!list) return
    Alert.alert('Delete list', `Delete "${list.name}" for everyone?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteList.mutateAsync(list.id)
            router.back()
          } catch (err) {
            Toast.show({
              type: 'error',
              text1: 'Could not delete list',
              text2: err instanceof Error ? err.message : 'Try again.',
            })
          }
        },
      },
    ])
  }

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        styles.container,
        { backgroundColor: wallpaperActive ? 'transparent' : colors.background },
        animatedPaddingStyle,
      ]}
    >
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]} numberOfLines={1}>
          {list?.name ?? 'Shared List'}
        </Text>
        {items.length > 0 && (
          <Pressable
            onPress={handlePickRandom}
            style={[styles.pickBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="shuffle-outline" size={16} color={colors.onPrimary} />
            <Text style={[styles.pickBtnText, { color: colors.onPrimary }]}>Pick</Text>
          </Pressable>
        )}
        {isOwner && (
          <Pressable onPress={handleDeleteList} hitSlop={8}>
            <Ionicons name="trash-outline" size={20} color={colors.error} />
          </Pressable>
        )}
      </View>

      {isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 20, paddingBottom: 24, gap: 16 }}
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
          {list?.description ? (
            <Text style={[styles.desc, { color: colors.onSurfaceVariant }]}>
              {list.description}
            </Text>
          ) : null}

          {/* Members Row */}
          <View style={styles.membersWrap}>
            {members.map((m) => (
              <View
                key={m.user_id}
                style={[styles.memberChip, { backgroundColor: colors.surfaceContainer }]}
              >
                <Text style={[styles.memberText, { color: colors.onSurface }]}>
                  @{m.profile.username}
                </Text>
              </View>
            ))}
            {isOwner && (
              <Pressable
                onPress={() => {
                  hapticLight()
                  setShowInvite(true)
                }}
                style={[styles.inviteChip, { borderColor: colors.primary }]}
              >
                <Ionicons name="person-add-outline" size={14} color={colors.primary} />
                <Text style={[styles.inviteChipText, { color: colors.primary }]}>Invite</Text>
              </Pressable>
            )}
          </View>

          {/* Items */}
          {items.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="film-outline" size={44} color={colors.outlineVariant} />
              <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>List is empty</Text>
              <Text style={[styles.emptySub, { color: colors.onSurfaceVariant }]}>
                Open any show or movie and tap "Shared List" to add titles here.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {items.map((item) => {
                const posterUri = getImageUrl(item.poster_path, 'w185')
                const hasVoted = !!user?.id && item.votes.includes(user.id)
                const canRemove = isOwner || item.added_by === user?.id
                return (
                  <Pressable
                    key={item.id}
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
                      styles.itemCard,
                      {
                        backgroundColor: colors.surfaceContainer,
                        borderColor: 'rgba(255,255,255,0.06)',
                      },
                    ]}
                  >
                    <View style={[styles.poster, { backgroundColor: colors.surfaceContainerHighest }]}>
                      {posterUri ? (
                        <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
                      ) : (
                        <Ionicons name="film-outline" size={18} color={colors.outline} />
                      )}
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={[styles.itemTitle, { color: colors.onSurface }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={[styles.itemMeta, { color: colors.onSurfaceVariant }]}>
                        {item.media_type === 'show' ? 'TV Show' : 'Movie'}
                        {item.added_by_profile?.username
                          ? ` · added by @${item.added_by_profile.username}`
                          : ''}
                      </Text>
                    </View>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation()
                        hapticLight()
                        toggleVote.mutate({ listId: id!, itemId: item.id })
                      }}
                      style={[
                        styles.voteBtn,
                        {
                          backgroundColor: hasVoted
                            ? colors.primary
                            : colors.surfaceContainerHighest,
                        },
                      ]}
                    >
                      <Ionicons
                        name={hasVoted ? 'arrow-up-circle' : 'arrow-up-circle-outline'}
                        size={16}
                        color={hasVoted ? colors.onPrimary : colors.onSurfaceVariant}
                      />
                      <Text
                        style={[
                          styles.voteCount,
                          { color: hasVoted ? colors.onPrimary : colors.onSurface },
                        ]}
                      >
                        {item.votes.length}
                      </Text>
                    </Pressable>

                    {canRemove && (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation()
                          hapticLight()
                          removeItem.mutate({ listId: id!, itemId: item.id })
                        }}
                        hitSlop={8}
                      >
                        <Ionicons name="close" size={18} color={colors.outline} />
                      </Pressable>
                    )}
                  </Pressable>
                )
              })}
            </View>
          )}

          {/* Discussion / Chat Section */}
          <View style={styles.chatSection}>
            <View style={styles.chatHeader}>
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.primary} />
              <Text style={[styles.chatSectionTitle, { color: colors.onSurface }]}>
                Discussion
              </Text>
              {messages.length > 0 && (
                <View style={[styles.chatCountBadge, { backgroundColor: colors.surfaceContainer }]}>
                  <Text style={[styles.chatCountText, { color: colors.onSurfaceVariant }]}>
                    {messages.length}
                  </Text>
                </View>
              )}
            </View>

            {messagesLoading ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
            ) : messagesError ? (
              <View
                style={[
                  styles.chatEmptyBox,
                  { backgroundColor: colors.surfaceContainer, borderColor: 'rgba(255,255,255,0.06)' },
                ]}
              >
                <Text style={[styles.chatEmptyText, { color: colors.onSurfaceVariant }]}>
                  Discussion unavailable: {messagesErrorObj instanceof Error ? messagesErrorObj.message : 'Run migration 00024 in Supabase SQL Editor.'}
                </Text>
              </View>
            ) : messages.length === 0 ? (
              <View
                style={[
                  styles.chatEmptyBox,
                  { backgroundColor: colors.surfaceContainer, borderColor: 'rgba(255,255,255,0.06)' },
                ]}
              >
                <Text style={[styles.chatEmptyText, { color: colors.onSurfaceVariant }]}>
                  No messages yet. Ask "9pm tonight?" or drop a quick note below.
                </Text>
              </View>
            ) : (
              <View style={styles.chatMessages}>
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
                {buildChatListItems(messages).map((item) => {
                  if (item.type === 'date') {
                    return (
                      <View key={item.id} style={{ alignItems: 'center', marginVertical: 8 }}>
                        <View
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 4,
                            borderRadius: 999,
                            backgroundColor: colors.surfaceContainer,
                          }}
                        >
                          <Text
                            style={{
                              fontFamily: 'Inter_600SemiBold',
                              fontSize: 11,
                              color: colors.onSurfaceVariant,
                            }}
                          >
                            {item.label}
                          </Text>
                        </View>
                      </View>
                    )
                  }
                  const msg = item.message
                  return (
                    <MessageBubble
                      key={item.id}
                      message={msg}
                      currentUserId={user?.id ?? null}
                      repliedMessage={msg.reply_to_id ? messageMap.get(msg.reply_to_id) : null}
                      showAuthorHeader={item.showAuthorHeader}
                      isFirstInGroup={item.isFirstInGroup}
                      isLastInGroup={item.isLastInGroup}
                      onLongPress={setActionTarget}
                      onSwipeReply={(m) => {
                        setEditingMsg(null)
                        setReplyingTo(m)
                      }}
                      onToggleReaction={(messageId, emoji) =>
                        toggleReaction.mutate({ listId: id!, messageId, emoji })
                      }
                    />
                  )
                })}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {/* Pinned Discussion Composer */}
      {!isLoading && !!list && (
        <ChatComposer
          placeholder='Comment on list (e.g. "9pm tonight?")'
          keyboardOpen={keyboardOpen}
          isPending={sendMessage.isPending || editMessage.isPending}
          typingLabel={typingLabel}
          replyingTo={replyingTo}
          editingMessage={editingMsg}
          stickersEnabled={false}
          onCancelReplyOrEdit={() => {
            setReplyingTo(null)
            setEditingMsg(null)
          }}
          onTyping={notifyTyping}
          onFocusInput={() =>
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150)
          }
          onSend={handleSendMessage}
          onSaveEdit={handleSaveEdit}
        />
      )}

      <MessageActionSheet
        message={actionTarget}
        currentUserId={user?.id ?? null}
        canModerate={isOwner}
        onClose={() => setActionTarget(null)}
        onReact={(messageId, emoji) =>
          toggleReaction.mutate({ listId: id!, messageId, emoji })
        }
        onReply={(m) => {
          setEditingMsg(null)
          setReplyingTo(m)
        }}
        onEdit={(m) => {
          setReplyingTo(null)
          setEditingMsg(m)
        }}
        onDelete={handleDeleteMessage}
      />

      {/* Invite Friend Sheet */}
      <OverlaySheet visible={showInvite} onClose={() => setShowInvite(false)} maxHeight="75%">
        <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>
          Invite friend to list
        </Text>
        <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
          {invitableFriends.length === 0 ? (
            <Text style={{ color: colors.onSurfaceVariant, paddingVertical: 18 }}>
              All of your accepted friends are already on this list (or add friends first).
            </Text>
          ) : (
            invitableFriends.map((f) => (
              <Pressable
                key={f.id}
                onPress={async () => {
                  hapticSuccess()
                  try {
                    await addMember.mutateAsync({ listId: id!, userId: f.friend.id })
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
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 10,
  },
  headerTitle: { fontFamily: 'Inter', fontSize: 19, fontWeight: '700', flex: 1 },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  pickBtnText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  desc: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20 },
  membersWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  memberChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  memberText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600' },
  inviteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  inviteChipText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', paddingTop: 28, paddingBottom: 12, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700' },
  emptySub: { fontFamily: 'Inter', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  poster: {
    width: 48,
    height: 72,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImg: { width: '100%', height: '100%' },
  itemTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  itemMeta: { fontFamily: 'Inter', fontSize: 12 },
  voteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  voteCount: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  sheetTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  inviteName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
  chatSection: {
    gap: 10,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingTop: 8,
  },
  chatSectionTitle: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
  chatCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chatCountText: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
  },
  chatEmptyBox: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  chatEmptyText: {
    fontFamily: 'Inter',
    fontSize: 13,
    lineHeight: 18,
  },
  chatMessages: {
    gap: 10,
  },
  loadOlderBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  loadOlderText: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
  },
})
