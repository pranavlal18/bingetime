import { useCallback, useEffect, useState } from 'react'
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Share,
  StyleSheet,
} from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import {
  useAcceptFriendRequest,
  useFriendships,
  useMyProfile,
  useRecommendationsInbox,
  useRemoveFriendship,
  useSearchProfiles,
  useSendFriendRequest,
  useUpdateMyProfile,
} from '@/lib/queries/friends'
import { useSharedLists, useSharedListUnreadCounts } from '@/lib/queries/sharedLists'
import { useChatThreads } from '@/lib/queries/chats'
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function FriendsScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()
  const { invite } = useLocalSearchParams<{ invite?: string }>()

  const { data: myProfile, isLoading: profileLoading, refetch: refetchProfile } = useMyProfile()
  const updateProfile = useUpdateMyProfile()
  const {
    data: friendships,
    isLoading: friendsLoading,
    refetch: refetchFriends,
  } = useFriendships()
  const { data: inbox, refetch: refetchInbox } = useRecommendationsInbox()
  const { data: sharedLists, refetch: refetchLists } = useSharedLists()
  const { data: listUnreads = {}, refetch: refetchListUnreads } = useSharedListUnreadCounts()
  const { data: chatThreads = [], refetch: refetchChats } = useChatThreads()
  const { animatedPaddingStyle, onLayout } = useKeyboardOverlap(true)
  const [refreshing, setRefreshing] = useState(false)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([
      refetchProfile(),
      refetchFriends(),
      refetchInbox(),
      refetchLists(),
      refetchListUnreads(),
      refetchChats(),
    ])
    setRefreshing(false)
  }, [refetchProfile, refetchFriends, refetchInbox, refetchLists, refetchListUnreads, refetchChats])

  const [searchQuery, setSearchQuery] = useState('')
  const [editingHandle, setEditingHandle] = useState(false)
  const [handleDraft, setHandleDraft] = useState('')

  useEffect(() => {
    if (invite && typeof invite === 'string') {
      setSearchQuery(invite.replace(/^@/, ''))
    }
  }, [invite])

  const { data: searchResults, isFetching: searching } = useSearchProfiles(searchQuery)
  const sendRequest = useSendFriendRequest()
  const acceptRequest = useAcceptFriendRequest()
  const removeFriendship = useRemoveFriendship()

  const incoming = (friendships ?? []).filter((f) => f.direction === 'incoming')
  const outgoing = (friendships ?? []).filter((f) => f.direction === 'outgoing')
  const accepted = (friendships ?? []).filter((f) => f.direction === 'accepted')
  const existingPartnerIds = new Set((friendships ?? []).map((f) => f.friend.id))
  const unreadInboxCount = (inbox ?? []).filter((r) => !r.seen_at).length
  const unreadChatCount = chatThreads.reduce((sum, t) => sum + (t.unread_count || 0), 0)
  const unreadListChatCount = Object.values(listUnreads).reduce((a, b) => a + b, 0)

  const handleShareInvite = async () => {
    if (!myProfile?.username) return
    hapticLight()
    const link = `bingetime://invite/${myProfile.username}`
    try {
      await Share.share({
        message: `Add me on BingeTime! My handle is @${myProfile.username}\n${link}`,
      })
    } catch {
      // cancelled
    }
  }

  const handleSaveHandle = async () => {
    try {
      await updateProfile.mutateAsync({ username: handleDraft })
      hapticSuccess()
      setEditingHandle(false)
      Toast.show({ type: 'success', text1: 'Username updated' })
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Invalid username',
        text2: err instanceof Error ? err.message : 'Try another handle.',
      })
    }
  }

  const handleSendRequest = async (userId: string, username: string) => {
    hapticLight()
    try {
      await sendRequest.mutateAsync({ userId })
      hapticSuccess()
      Toast.show({ type: 'success', text1: `Friend request sent to @${username}` })
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not send request',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  return (
    <Animated.View
      onLayout={onLayout}
      style={[styles.container, { backgroundColor: wallpaperActive ? 'transparent' : colors.background }, animatedPaddingStyle]}
    >
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => {
            hapticLight()
            router.back()
          }}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]}>Friends</Text>
        <Pressable
          onPress={handleShareInvite}
          style={[styles.inviteBtn, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="share-outline" size={16} color={colors.onPrimary} />
          <Text style={[styles.inviteBtnText, { color: colors.onPrimary }]}>Invite</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 36, gap: 16 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Quick Links: Recommendations Inbox & Shared Lists */}
        <View style={styles.quickRow}>
          <Pressable
            onPress={() => {
              hapticLight()
              router.push('/friends/inbox' as any)
            }}
            style={[
              styles.quickCard,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.06)',
              },
            ]}
          >
            <View style={styles.quickTop}>
              <Ionicons name="mail-unread-outline" size={20} color={colors.primary} />
              {unreadInboxCount > 0 && (
                <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.badgeText, { color: colors.onPrimary }]}>
                    {unreadInboxCount}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.quickTitle, { color: colors.onSurface }]}>Inbox</Text>
            <Text style={[styles.quickSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              Picks
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight()
              router.push('/chats' as any)
            }}
            style={[
              styles.quickCard,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.06)',
              },
            ]}
          >
            <View style={styles.quickTop}>
              <Ionicons name="chatbubbles-outline" size={20} color={colors.primary} />
              {unreadChatCount > 0 && (
                <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.badgeText, { color: colors.onPrimary }]}>
                    {unreadChatCount}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.quickTitle, { color: colors.onSurface }]}>Chats</Text>
            <Text style={[styles.quickSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              DMs & Clubs
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight()
              router.push('/lists' as any)
            }}
            style={[
              styles.quickCard,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.06)',
              },
            ]}
          >
            <View style={styles.quickTop}>
              <Ionicons name="list-outline" size={20} color={colors.primary} />
              {unreadListChatCount > 0 ? (
                <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.badgeText, { color: colors.onPrimary }]}>
                    {unreadListChatCount}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.quickCount, { color: colors.primary }]}>
                  {sharedLists?.length ?? 0}
                </Text>
              )}
            </View>
            <Text style={[styles.quickTitle, { color: colors.onSurface }]}>Lists</Text>
            <Text style={[styles.quickSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              Watchlists
            </Text>
          </Pressable>
        </View>

        {/* My Handle Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: 'rgba(255,255,255,0.06)',
            },
          ]}
        >
          <Text style={[styles.sectionKicker, { color: colors.outline }]}>YOUR HANDLE</Text>
          {profileLoading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
          ) : editingHandle ? (
            <View style={{ marginTop: 8, gap: 10 }}>
              <TextInput
                value={handleDraft}
                onChangeText={setHandleDraft}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="username"
                placeholderTextColor={colors.outline}
                maxLength={24}
                style={[
                  styles.searchInput,
                  { backgroundColor: colors.surfaceContainerHighest, color: colors.onSurface },
                ]}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 14 }}>
                <Pressable onPress={() => setEditingHandle(false)}>
                  <Text style={{ color: colors.onSurfaceVariant, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
                <Pressable onPress={handleSaveHandle} disabled={updateProfile.isPending}>
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    {updateProfile.isPending ? 'Saving...' : 'Save'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.handleRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.handleText, { color: colors.onSurface }]}>
                  @{myProfile?.username ?? '...'}
                </Text>
                <Text style={[styles.handleHint, { color: colors.onSurfaceVariant }]}>
                  Share this handle so friends can find you
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setHandleDraft(myProfile?.username ?? '')
                  setEditingHandle(true)
                }}
                style={[styles.editChip, { backgroundColor: colors.surfaceContainerHighest }]}
              >
                <Text style={[styles.editChipText, { color: colors.primary }]}>Edit</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Find Friends Search */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: 'rgba(255,255,255,0.06)',
            },
          ]}
        >
          <Text style={[styles.sectionKicker, { color: colors.outline }]}>ADD FRIEND</Text>
          <View style={styles.searchBar}>
            <Ionicons name="search-outline" size={18} color={colors.outline} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Search by @username..."
              placeholderTextColor={colors.outline}
              style={[styles.searchField, { color: colors.onSurface }]}
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={colors.outline} />
              </Pressable>
            )}
          </View>

          {searchQuery.trim().length >= 2 && (
            <View style={{ marginTop: 10, gap: 8 }}>
              {searching ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 10 }} />
              ) : (searchResults ?? []).length === 0 ? (
                <Text style={{ color: colors.onSurfaceVariant, fontSize: 13 }}>
                  No users found matching "{searchQuery.trim()}"
                </Text>
              ) : (
                (searchResults ?? []).map((u) => {
                  const alreadyConnected = existingPartnerIds.has(u.id)
                  return (
                    <View key={u.id} style={styles.personRow}>
                      <View style={[styles.avatar, { backgroundColor: colors.surfaceContainerHighest }]}>
                        <Text style={[styles.avatarText, { color: colors.primary }]}>
                          {(u.display_name || u.username)[0]?.toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.personName, { color: colors.onSurface }]}>
                          {u.display_name || u.username}
                        </Text>
                        <Text style={[styles.personHandle, { color: colors.onSurfaceVariant }]}>
                          @{u.username}
                        </Text>
                      </View>
                      {alreadyConnected ? (
                        <Text style={{ color: colors.onSurfaceVariant, fontSize: 12, fontWeight: '600' }}>
                          Connected
                        </Text>
                      ) : (
                        <Pressable
                          onPress={() => handleSendRequest(u.id, u.username)}
                          style={[styles.smallBtn, { backgroundColor: colors.primary }]}
                        >
                          <Text style={[styles.smallBtnText, { color: colors.onPrimary }]}>Add</Text>
                        </Pressable>
                      )}
                    </View>
                  )
                })
              )}
            </View>
          )}
        </View>

        {/* Incoming Requests */}
        {incoming.length > 0 && (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.06)',
              },
            ]}
          >
            <Text style={[styles.sectionKicker, { color: colors.primary }]}>
              FRIEND REQUESTS ({incoming.length})
            </Text>
            <View style={{ marginTop: 10, gap: 10 }}>
              {incoming.map((req) => (
                <View key={req.id} style={styles.personRow}>
                  <View style={[styles.avatar, { backgroundColor: colors.surfaceContainerHighest }]}>
                    <Text style={[styles.avatarText, { color: colors.primary }]}>
                      {(req.friend.display_name || req.friend.username)[0]?.toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.personName, { color: colors.onSurface }]}>
                      {req.friend.display_name || req.friend.username}
                    </Text>
                    <Text style={[styles.personHandle, { color: colors.onSurfaceVariant }]}>
                      @{req.friend.username}
                    </Text>
                  </View>
                  <Pressable
                    onPress={async () => {
                      try {
                        await acceptRequest.mutateAsync(req.id)
                        hapticSuccess()
                        Toast.show({ type: 'success', text1: `Now friends with @${req.friend.username}` })
                      } catch (err) {
                        Toast.show({
                          type: 'error',
                          text1: 'Could not accept request',
                          text2: err instanceof Error ? err.message : 'Try again.',
                        })
                      }
                    }}
                    disabled={acceptRequest.isPending || removeFriendship.isPending}
                    style={[styles.smallBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.smallBtnText, { color: colors.onPrimary }]}>Accept</Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      hapticLight()
                      try {
                        await removeFriendship.mutateAsync(req.id)
                      } catch (err) {
                        Toast.show({
                          type: 'error',
                          text1: 'Could not decline request',
                          text2: err instanceof Error ? err.message : 'Try again.',
                        })
                      }
                    }}
                    disabled={acceptRequest.isPending || removeFriendship.isPending}
                    style={[styles.smallBtn, { backgroundColor: colors.surfaceContainerHighest }]}
                  >
                    <Ionicons name="close" size={16} color={colors.onSurfaceVariant} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Accepted Friends */}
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
            YOUR FRIENDS ({accepted.length})
          </Text>
          {friendsLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
          ) : accepted.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.onSurfaceVariant }]}>
              No friends connected yet. Share your @username or search above to add someone!
            </Text>
          ) : (
            <View style={{ marginTop: 10, gap: 8 }}>
              {accepted.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    hapticLight()
                    router.push(`/friends/${item.friend.id}` as any)
                  }}
                  style={styles.personRow}
                >
                  <View style={[styles.avatar, { backgroundColor: colors.surfaceContainerHighest }]}>
                    <Text style={[styles.avatarText, { color: colors.primary }]}>
                      {(item.friend.display_name || item.friend.username)[0]?.toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.personName, { color: colors.onSurface }]}>
                      {item.friend.display_name || item.friend.username}
                    </Text>
                    <Text style={[styles.personHandle, { color: colors.onSurfaceVariant }]}>
                      @{item.friend.username}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.outlineVariant} />
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Outgoing Requests */}
        {outgoing.length > 0 && (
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
              SENT REQUESTS ({outgoing.length})
            </Text>
            <View style={{ marginTop: 10, gap: 8 }}>
              {outgoing.map((req) => (
                <View key={req.id} style={styles.personRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.personName, { color: colors.onSurface }]}>
                      @{req.friend.username}
                    </Text>
                    <Text style={[styles.personHandle, { color: colors.onSurfaceVariant }]}>
                      Pending acceptance
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      hapticLight()
                      removeFriendship.mutate(req.id)
                    }}
                    style={[styles.editChip, { backgroundColor: colors.surfaceContainerHighest }]}
                  >
                    <Text style={{ color: colors.onSurfaceVariant, fontSize: 12, fontWeight: '600' }}>
                      Cancel
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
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
  headerTitle: { fontFamily: 'Inter', fontSize: 20, fontWeight: '700', flex: 1 },
  inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  inviteBtnText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  quickRow: { flexDirection: 'row', gap: 12 },
  quickCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  quickTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  quickTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  quickSub: { fontFamily: 'Inter', fontSize: 12 },
  quickCount: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700' },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  sectionKicker: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  handleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 12,
  },
  handleText: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  handleHint: { fontFamily: 'Inter', fontSize: 12, marginTop: 2 },
  editChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  editChipText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600' },
  searchInput: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Inter',
    fontSize: 15,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchField: { flex: 1, fontFamily: 'Inter', fontSize: 14, padding: 0 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700' },
  personName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
  personHandle: { fontFamily: 'Inter', fontSize: 12 },
  smallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  emptyText: { fontFamily: 'Inter', fontSize: 13, marginTop: 10, lineHeight: 19 },
})
