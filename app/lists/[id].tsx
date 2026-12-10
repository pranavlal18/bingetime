import { useState } from 'react'
import {
  Alert,
  Modal,
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  StyleSheet,
} from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { useAuth } from '@/contexts/AuthContext'
import { getImageUrl } from '@/lib/tmdb'
import { useFriendships } from '@/lib/queries/friends'
import {
  useAddSharedListMember,
  useDeleteSharedList,
  useRemoveSharedListItem,
  useSharedListDetail,
  useToggleSharedListVote,
} from '@/lib/queries/sharedLists'
import { hapticLight, hapticSuccess } from '@/utils/haptics'

export default function SharedListDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const { user } = useAuth()
  const insets = useSafeAreaInsets()

  const { data, isLoading } = useSharedListDetail(id ?? '')
  const { data: friendships } = useFriendships()
  const addMember = useAddSharedListMember()
  const toggleVote = useToggleSharedListVote()
  const removeItem = useRemoveSharedListItem()
  const deleteList = useDeleteSharedList()

  const [showInvite, setShowInvite] = useState(false)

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
          onPress: () =>
            router.push(
              winner.media_type === 'show'
                ? (`/show/${winner.tmdb_id}` as any)
                : (`/movie/${winner.tmdb_id}` as any)
            ),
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
    <View style={[styles.container, { backgroundColor: colors.background }]}>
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
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, gap: 16 }}
          showsVerticalScrollIndicator={false}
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
                      router.push(
                        item.media_type === 'show'
                          ? (`/show/${item.tmdb_id}` as any)
                          : (`/movie/${item.tmdb_id}` as any)
                      )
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
        </ScrollView>
      )}

      {/* Invite Friend Modal */}
      <Modal
        visible={showInvite}
        transparent
        animationType="slide"
        onRequestClose={() => setShowInvite(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setShowInvite(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: colors.surfaceContainer }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.handle} />
            <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>
              Invite friend to list
            </Text>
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
          </Pressable>
        </Pressable>
      </Modal>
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
  empty: { alignItems: 'center', paddingTop: 56, paddingHorizontal: 24, gap: 8 },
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 4,
  },
  sheetTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', marginBottom: 4 },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  inviteName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
})
