import { useCallback, useState } from 'react'
import {
  Keyboard,
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
  TextInput,
  ActivityIndicator,
  StyleSheet,
} from 'react-native'
import { Stack, router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { useFriendships } from '@/lib/queries/friends'
import {
  useCreateSharedList,
  useSharedLists,
  useSharedListUnreadCounts,
} from '@/lib/queries/sharedLists'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function SharedListsScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()

  const { data: lists, isLoading, refetch } = useSharedLists()
  const { data: unreadCounts = {}, refetch: refetchUnreads } = useSharedListUnreadCounts()
  const { data: friendships, refetch: refetchFriends } = useFriendships()
  const createList = useCreateSharedList()
  const [refreshing, setRefreshing] = useState(false)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([refetch(), refetchUnreads(), refetchFriends()])
    setRefreshing(false)
  }, [refetch, refetchUnreads, refetchFriends])

  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])

  const closeCreate = useCallback(() => {
    Keyboard.dismiss()
    setShowCreate(false)
  }, [])

  const acceptedFriends = (friendships ?? []).filter((f) => f.direction === 'accepted')

  const toggleMember = (uid: string) => {
    hapticLight()
    setMemberIds((prev) => (prev.includes(uid) ? prev.filter((i) => i !== uid) : [...prev, uid]))
  }

  const handleCreate = async () => {
    if (!name.trim()) return
    try {
      const id = await createList.mutateAsync({ name, description, memberIds })
      hapticSuccess()
      setShowCreate(false)
      setName('')
      setDescription('')
      setMemberIds([])
      router.push(`/lists/${id}` as any)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not create list',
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
        <Text style={[styles.headerTitle, { color: colors.onSurface }]}>Shared Lists</Text>
        <Pressable
          onPress={() => {
            hapticLight()
            setShowCreate(true)
          }}
          style={[styles.newBtn, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="add" size={18} color={colors.onPrimary} />
          <Text style={[styles.newBtnText, { color: colors.onPrimary }]}>New</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 36, gap: 12 }}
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
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : (lists ?? []).length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="list-outline" size={52} color={colors.outlineVariant} />
            <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
              No shared lists yet
            </Text>
            <Text style={[styles.emptySub, { color: colors.onSurfaceVariant }]}>
              Create a collaborative watchlist like "Friday Movie Night" and invite friends to add and vote on titles.
            </Text>
            <Pressable
              onPress={() => setShowCreate(true)}
              style={[styles.emptyCta, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.emptyCtaText, { color: colors.onPrimary }]}>
                Create Shared List
              </Text>
            </Pressable>
          </View>
        ) : (
          (lists ?? []).map((list) => {
            const unread = unreadCounts[list.id] ?? 0
            return (
              <Pressable
                key={list.id}
                onPress={() => {
                  hapticLight()
                  router.push(`/lists/${list.id}` as any)
                }}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: unread > 0 ? colors.primary : 'rgba(255,255,255,0.06)',
                  },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: colors.surfaceContainerHighest }]}>
                  <Ionicons name="people-outline" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: colors.onSurface }]}>{list.name}</Text>
                  {list.description ? (
                    <Text style={[styles.cardDesc, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                      {list.description}
                    </Text>
                  ) : null}
                  <Text style={[styles.cardMeta, { color: colors.outline }]}>
                    {list.member_count} member{list.member_count !== 1 ? 's' : ''} · {list.item_count} title
                    {list.item_count !== 1 ? 's' : ''}
                  </Text>
                </View>
                {unread > 0 && (
                  <View style={[styles.unreadPill, { backgroundColor: colors.primary }]}>
                    <Text style={[styles.unreadText, { color: colors.onPrimary }]}>{unread}</Text>
                  </View>
                )}
                <Ionicons name="chevron-forward" size={18} color={colors.outlineVariant} />
              </Pressable>
            )
          })
        )}
      </ScrollView>

      {/* Create Shared List Sheet */}
      <OverlaySheet visible={showCreate} onClose={closeCreate} maxHeight="90%">
        <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>New Shared List</Text>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
          contentContainerStyle={styles.sheetScrollContent}
        >
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="List name (e.g. Friday Movie Night)"
                placeholderTextColor={colors.outline}
                maxLength={60}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceContainerHighest, color: colors.onSurface },
                ]}
              />
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Description (optional)"
                placeholderTextColor={colors.outline}
                maxLength={200}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceContainerHighest, color: colors.onSurface },
                ]}
              />

              {acceptedFriends.length > 0 && (
                <>
                  <Text style={[styles.inviteLabel, { color: colors.onSurfaceVariant }]}>
                    Invite friends (optional)
                  </Text>
                  <ScrollView
                    style={{ maxHeight: 150, marginBottom: 4 }}
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                  >
                    {acceptedFriends.map((f) => {
                      const picked = memberIds.includes(f.friend.id)
                      return (
                        <Pressable
                          key={f.id}
                          onPress={() => toggleMember(f.friend.id)}
                          style={styles.memberRow}
                        >
                          <Text style={[styles.memberName, { color: colors.onSurface }]}>
                            {f.friend.display_name || f.friend.username}{' '}
                            <Text style={{ color: colors.onSurfaceVariant }}>
                              @{f.friend.username}
                            </Text>
                          </Text>
                          <Ionicons
                            name={picked ? 'checkmark-circle' : 'ellipse-outline'}
                            size={20}
                            color={picked ? colors.primary : colors.outlineVariant}
                          />
                        </Pressable>
                      )
                    })}
                  </ScrollView>
                </>
              )}

              <Pressable
                onPress={handleCreate}
                disabled={!name.trim() || createList.isPending}
                style={[
                  styles.createBtn,
                  {
                    backgroundColor: name.trim() ? colors.primary : colors.surfaceContainerHighest,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.createBtnText,
                    { color: name.trim() ? colors.onPrimary : colors.onSurfaceVariant },
                  ]}
                >
                  {createList.isPending ? 'Creating...' : 'Create List'}
                </Text>
              </Pressable>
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
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  newBtnText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingTop: 64, paddingHorizontal: 24, gap: 10 },
  emptyTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  emptySub: { fontFamily: 'Inter', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyCta: {
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
  },
  emptyCtaText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700' },
  cardDesc: { fontFamily: 'Inter', fontSize: 13, marginTop: 2 },
  cardMeta: { fontFamily: 'Inter', fontSize: 12, marginTop: 4 },
  unreadPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
  sheetScrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  sheetTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', marginBottom: 12 },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: 'Inter',
    fontSize: 14,
  },
  inviteLabel: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600', marginTop: 4 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  memberName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600' },
  createBtn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  createBtnText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
})
