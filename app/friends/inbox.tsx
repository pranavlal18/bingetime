import { useCallback, useState } from 'react'
import { View, Text, ScrollView, Pressable, RefreshControl, ActivityIndicator, StyleSheet } from 'react-native'
import { Stack, router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import {
  useDeleteRecommendation,
  useMarkRecommendationSeen,
  useRecommendationsInbox,
} from '@/lib/queries/friends'
import { useGetOrCreateDmThread } from '@/lib/queries/chats'
import Toast from 'react-native-toast-message'
import { hapticLight } from '@/utils/haptics'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function RecommendationsInboxScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { data: items, isLoading, refetch } = useRecommendationsInbox()
  const markSeen = useMarkRecommendationSeen()
  const deleteRec = useDeleteRecommendation()
  const openDm = useGetOrCreateDmThread()
  const [refreshing, setRefreshing] = useState(false)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetch()
    setRefreshing(false)
  }, [refetch])

  return (
    <View style={[styles.container, { backgroundColor: wallpaperActive ? 'transparent' : colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]}>
          Recommended by Friends
        </Text>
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
        ) : (items ?? []).length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="mail-open-outline" size={48} color={colors.outlineVariant} />
            <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>Inbox is empty</Text>
            <Text style={[styles.emptySub, { color: colors.onSurfaceVariant }]}>
              When a friend sends you a show or movie recommendation, it shows up here.
            </Text>
          </View>
        ) : (
          (items ?? []).map((rec) => {
            const posterUri = getImageUrl(rec.poster_path, 'w185')
            const isUnread = !rec.seen_at
            return (
              <Pressable
                key={rec.id}
                onPress={() => {
                  hapticLight()
                  if (isUnread) markSeen.mutate(rec.id)
                  if (!rec.tmdb_id) {
                    Toast.show({ type: 'error', text1: 'Title details unavailable' })
                    return
                  }
                  prefetchTitleDetails(
                    rec.media_type === 'show' ? 'tv' : 'movie',
                    rec.tmdb_id,
                    queryClient
                  )
                  router.push({
                    pathname: rec.media_type === 'show' ? '/show/[id]' : '/movie/[id]',
                    params: {
                      id: String(rec.tmdb_id),
                      title: rec.title,
                      poster: rec.poster_path ?? '',
                    },
                  } as any)
                }}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: isUnread ? colors.primary : 'rgba(255,255,255,0.06)',
                  },
                ]}
              >
                <View style={[styles.poster, { backgroundColor: colors.surfaceContainerHighest }]}>
                  {posterUri ? (
                    <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
                  ) : (
                    <Ionicons name="film-outline" size={20} color={colors.outline} />
                  )}
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.sender, { color: colors.primary }]}>
                      @{rec.sender?.username ?? 'friend'}
                    </Text>
                    <Text style={[styles.kind, { color: colors.outline }]}>
                      · {rec.media_type === 'show' ? 'TV Show' : 'Movie'}
                    </Text>
                  </View>
                  <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={1}>
                    {rec.title}
                  </Text>
                  {rec.note ? (
                    <Text style={[styles.note, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
                      "{rec.note}"
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={async (e) => {
                    e.stopPropagation()
                    if (!rec.sender?.id) return
                    hapticLight()
                    if (isUnread) markSeen.mutate(rec.id)
                    try {
                      const threadId = await openDm.mutateAsync(rec.sender.id)
                      router.push(`/chats/${threadId}` as any)
                    } catch (err) {
                      Toast.show({
                        type: 'error',
                        text1: 'Could not open chat',
                        text2: err instanceof Error ? err.message : 'Try again.',
                      })
                    }
                  }}
                  disabled={openDm.isPending || !rec.sender?.id}
                  hitSlop={8}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: colors.surfaceContainerHighest,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Ionicons name="chatbubble-outline" size={14} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Chat</Text>
                </Pressable>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation()
                    hapticLight()
                    deleteRec.mutate(rec.id)
                  }}
                  hitSlop={10}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.outline} />
                </Pressable>
              </Pressable>
            )
          })
        )}
      </ScrollView>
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
  empty: { alignItems: 'center', paddingTop: 64, paddingHorizontal: 28, gap: 8 },
  emptyTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', marginTop: 8 },
  emptySub: { fontFamily: 'Inter', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  poster: {
    width: 54,
    height: 80,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImg: { width: '100%', height: '100%' },
  sender: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700' },
  kind: { fontFamily: 'Inter', fontSize: 12 },
  title: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700' },
  note: { fontFamily: 'Inter', fontSize: 13, fontStyle: 'italic' },
})
