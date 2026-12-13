import { Alert, View, Text, ScrollView, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import {
  useFriendships,
  useFriendTasteSummary,
  useRemoveFriendship,
} from '@/lib/queries/friends'
import { useGetOrCreateDmThread } from '@/lib/queries/chats'
import { hapticLight } from '@/utils/haptics'
import type { FriendTasteOverlapItem } from '@/types'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import { UserAvatar } from '@/components/UserAvatar'

function PosterShelf({
  title,
  subtitle,
  items,
  colors,
}: {
  title: string
  subtitle: string
  items: FriendTasteOverlapItem[]
  colors: ReturnType<typeof useTheme>['colors']
}) {
  const queryClient = useQueryClient()
  if (items.length === 0) return null

  return (
    <View style={{ gap: 10 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <Text style={[styles.shelfTitle, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[styles.shelfSub, { color: colors.onSurfaceVariant }]}>{subtitle}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
      >
        {items.map((item) => {
          const posterUri = getImageUrl(item.poster_path, 'w342')
          return (
            <Pressable
              key={`${item.media_type}-${item.id}`}
              onPress={() => {
                hapticLight()
                if (item.tmdb_id) {
                  prefetchTitleDetails(
                    item.media_type === 'show' ? 'tv' : 'movie',
                    item.tmdb_id,
                    queryClient
                  )
                }
                const routeId = item.tmdb_id ? String(item.tmdb_id) : item.id
                if (!routeId) return
                router.push({
                  pathname: item.media_type === 'show' ? '/show/[id]' : '/movie/[id]',
                  params: {
                    id: routeId,
                    title: item.title,
                    poster: item.poster_path ?? '',
                  },
                } as any)
              }}
              style={{ width: 104 }}
            >
              <View style={[styles.posterBox, { backgroundColor: colors.surfaceContainer }]}>
                {posterUri ? (
                  <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
                ) : (
                  <Ionicons name="film-outline" size={24} color={colors.outlineVariant} />
                )}
              </View>
              <Text style={[styles.posterTitle, { color: colors.onSurface }]} numberOfLines={2}>
                {item.title}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

export default function FriendDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()

  const { data: friendships } = useFriendships()
  const friendship = (friendships ?? []).find((f) => f.friend.id === id)
  const { data: summary, isLoading } = useFriendTasteSummary(id ?? '')
  const removeFriendship = useRemoveFriendship()
  const openDm = useGetOrCreateDmThread()

  const handleMessageFriend = async () => {
    if (!id) return
    hapticLight()
    try {
      const threadId = await openDm.mutateAsync(id)
      router.push(`/chats/${threadId}` as any)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not open chat',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  const handleUnfriend = () => {
    if (!friendship) return
    Alert.alert(
      'Remove friend',
      `Remove @${friendship.friend.username} from your friends?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeFriendship.mutateAsync(friendship.id)
              router.back()
            } catch (err) {
              Toast.show({
                type: 'error',
                text1: 'Could not remove friend',
                text2: err instanceof Error ? err.message : 'Try again.',
              })
            }
          },
        },
      ]
    )
  }

  return (
    <View style={[styles.container, { backgroundColor: wallpaperActive ? 'transparent' : colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]} numberOfLines={1}>
          {friendship?.friend.display_name || `@${friendship?.friend.username ?? 'Friend'}`}
        </Text>
        {friendship && (
          <Pressable onPress={handleUnfriend} hitSlop={8}>
            <Ionicons name="person-remove-outline" size={20} color={colors.error} />
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40, gap: 20 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile Header + Taste Match */}
        <View style={styles.hero}>
          <UserAvatar
            size={78}
            style={{ marginBottom: 12 }}
            customUrl={friendship?.friend.avatar_url}
            autoUrl={friendship?.friend.auto_avatar_url}
            name={friendship?.friend.display_name || friendship?.friend.username || 'Friend'}
          />
          <Text style={[styles.name, { color: colors.onSurface }]}>
            {friendship?.friend.display_name || friendship?.friend.username || 'Friend'}
          </Text>
          {friendship && (
            <Text style={[styles.handle, { color: colors.onSurfaceVariant }]}>
              @{friendship.friend.username}
            </Text>
          )}

          {friendship?.direction === 'accepted' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 12 }}>
              <Pressable
                onPress={handleMessageFriend}
                disabled={openDm.isPending}
                style={[styles.matchPill, { backgroundColor: colors.primary, marginTop: 0 }]}
              >
                <Ionicons name="chatbubble-outline" size={14} color={colors.onPrimary} />
                <Text style={[styles.matchText, { color: colors.onPrimary }]}>
                  {openDm.isPending ? 'Opening...' : 'Message'}
                </Text>
              </Pressable>

              {summary?.share_activity && summary.taste_match_pct !== undefined && (
                <>
                  <View style={[styles.matchPill, { backgroundColor: colors.surfaceContainer, marginTop: 0 }]}>
                    <Ionicons name="sparkles" size={14} color={colors.primary} />
                    <Text style={[styles.matchText, { color: colors.onSurface }]}>
                      {summary.taste_match_pct}% Taste Match
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      hapticLight()
                      router.push({ pathname: '/friends/blend', params: { friendId: id } } as any)
                    }}
                    style={[styles.matchPill, { backgroundColor: colors.surfaceContainer, marginTop: 0 }]}
                  >
                    <Ionicons name="pie-chart-outline" size={14} color={colors.primary} />
                    <Text style={[styles.matchText, { color: colors.onSurface }]}>
                      Compare Wrapped
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          )}
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
        ) : !summary?.is_friend ? (
          <Text style={[styles.notice, { color: colors.onSurfaceVariant }]}>
            Accept the friend request to compare watchlists and taste.
          </Text>
        ) : !summary.share_activity ? (
          <Text style={[styles.notice, { color: colors.onSurfaceVariant }]}>
            This friend has chosen to keep their watch activity private.
          </Text>
        ) : (
          <>
            {/* Shared Genres */}
            {summary.shared_genres && summary.shared_genres.length > 0 && (
              <View style={styles.genresWrap}>
                {summary.shared_genres.map((g) => (
                  <View
                    key={g}
                    style={[styles.genreChip, { backgroundColor: colors.surfaceContainer }]}
                  >
                    <Text style={[styles.genreText, { color: colors.onSurfaceVariant }]}>{g}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Stats Bento */}
            {summary.stats && (
              <View style={styles.statsGrid}>
                {[
                  { label: 'Shows', value: summary.stats.total_shows },
                  { label: 'Movies', value: summary.stats.total_movies },
                  { label: 'Episodes', value: summary.stats.total_episodes },
                  { label: 'Watch Hours', value: summary.stats.total_hours },
                ].map((stat) => (
                  <View
                    key={stat.label}
                    style={[
                      styles.statCard,
                      {
                        backgroundColor: colors.surfaceContainer,
                        borderColor: 'rgba(255,255,255,0.05)',
                      },
                    ]}
                  >
                    <Text style={[styles.statVal, { color: colors.primary }]}>{stat.value}</Text>
                    <Text style={[styles.statLbl, { color: colors.onSurfaceVariant }]}>
                      {stat.label}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Watchlist Overlap ("What should we watch together?") */}
            <PosterShelf
              title="Watch Together"
              subtitle="Titles in both of your watchlists"
              items={summary.common_watchlist ?? []}
              colors={colors}
            />

            {/* Shared Favorites */}
            <PosterShelf
              title="Shared Favorites"
              subtitle="Shows & movies you both love"
              items={summary.shared_favorites ?? []}
              colors={colors}
            />

            {(summary.common_watchlist?.length ?? 0) === 0 &&
              (summary.shared_favorites?.length ?? 0) === 0 && (
                <Text style={[styles.notice, { color: colors.onSurfaceVariant }]}>
                  No shared watchlist or favorite overlaps yet — send each other a recommendation or start a Shared List!
                </Text>
              )}
          </>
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
    gap: 12,
  },
  headerTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', flex: 1 },
  hero: { alignItems: 'center', paddingTop: 12, paddingHorizontal: 20 },
  avatar: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: { fontFamily: 'Inter', fontSize: 30, fontWeight: '700' },
  name: { fontFamily: 'Inter', fontSize: 22, fontWeight: '700' },
  handle: { fontFamily: 'Inter', fontSize: 14, marginTop: 2 },
  matchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    marginTop: 12,
  },
  matchText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  genresWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  genreChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  genreText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600' },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    gap: 12,
  },
  statCard: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 16,
    alignItems: 'center',
  },
  statVal: { fontFamily: 'Inter', fontSize: 22, fontWeight: '700' },
  statLbl: { fontFamily: 'Inter', fontSize: 12, marginTop: 2 },
  shelfTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700' },
  shelfSub: { fontFamily: 'Inter', fontSize: 12, marginTop: 2 },
  posterBox: {
    width: 104,
    height: 156,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImg: { width: '100%', height: '100%' },
  posterTitle: { fontFamily: 'Inter', fontSize: 12, fontWeight: '500', marginTop: 6 },
  notice: {
    fontFamily: 'Inter',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
    paddingVertical: 20,
    lineHeight: 20,
  },
})
