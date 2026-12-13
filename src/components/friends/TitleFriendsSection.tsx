import { memo, useState } from 'react'
import { View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { useFriendships, useTitleFriendsActivity } from '@/lib/queries/friends'
import { useGetOrCreateDmThread } from '@/lib/queries/chats'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { hapticLight } from '@/utils/haptics'
import { RecommendModal } from './RecommendModal'
import { AddToSharedListModal } from './AddToSharedListModal'
import { StartShowClubModal } from './StartShowClubModal'

interface TitleFriendsSectionProps {
  tmdbId: number | null
  mediaType: 'show' | 'movie'
  title: string
  posterPath: string | null
}

export const TitleFriendsSection = memo(function TitleFriendsSection({
  tmdbId,
  mediaType,
  title,
  posterPath,
}: TitleFriendsSectionProps) {
  const { colors } = useTheme()
  const { data: friends } = useTitleFriendsActivity(tmdbId, mediaType)
  const { data: friendships, isLoading: friendsLoading } = useFriendships()
  const openDm = useGetOrCreateDmThread()
  const [showRecommend, setShowRecommend] = useState(false)
  const [showAddList, setShowAddList] = useState(false)
  const [showClubModal, setShowClubModal] = useState(false)
  const [showDiscussModal, setShowDiscussModal] = useState(false)

  const acceptedFriends = (friendships ?? []).filter((f) => f.direction === 'accepted')

  const handleOpenDm = async (friendId: string) => {
    hapticLight()
    try {
      const threadId = await openDm.mutateAsync(friendId)
      setShowDiscussModal(false)
      router.push(`/chats/${threadId}` as any)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not open chat',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  if (!tmdbId) return null

  return (
    <View style={styles.wrap}>
      {/* Action pills */}
      <View style={styles.actionsRow}>
        <Pressable
          onPress={() => {
            hapticLight()
            setShowRecommend(true)
          }}
          style={[
            styles.actionPill,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: 'rgba(255,255,255,0.08)',
            },
          ]}
        >
          <Ionicons name="paper-plane-outline" size={16} color={colors.primary} />
          <Text style={[styles.actionText, { color: colors.onSurface }]}>Send to Friend</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticLight()
            setShowAddList(true)
          }}
          style={[
            styles.actionPill,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: 'rgba(255,255,255,0.08)',
            },
          ]}
        >
          <Ionicons name="list-outline" size={16} color={colors.primary} />
          <Text style={[styles.actionText, { color: colors.onSurface }]}>Shared List</Text>
        </Pressable>

        {mediaType === 'show' ? (
          <Pressable
            onPress={() => {
              hapticLight()
              setShowClubModal(true)
            }}
            style={[
              styles.actionPill,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.08)',
              },
            ]}
          >
            <Ionicons name="chatbubbles-outline" size={16} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.onSurface }]}>Show Club</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => {
              hapticLight()
              setShowDiscussModal(true)
            }}
            style={[
              styles.actionPill,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.08)',
              },
            ]}
          >
            <Ionicons name="chatbubble-outline" size={16} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.onSurface }]}>Discuss</Text>
          </Pressable>
        )}
      </View>

      {/* Friends watching / Watch Buddy progress */}
      {friends && friends.length > 0 && (
        <View
          style={[
            styles.buddiesCard,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: 'rgba(255,255,255,0.06)',
            },
          ]}
        >
          <View style={styles.buddiesHeader}>
            <Ionicons name="people-outline" size={16} color={colors.primary} />
            <Text style={[styles.buddiesTitle, { color: colors.onSurface }]}>
              {friends.length} friend{friends.length > 1 ? 's' : ''} {mediaType === 'show' ? 'tracking' : 'saved'} this
            </Text>
          </View>

          <View style={styles.chipsRow}>
            {friends.map((fr) => (
              <Pressable
                key={fr.friend_id}
                onPress={() => {
                  hapticLight()
                  router.push(`/friends/${fr.friend_id}` as any)
                }}
                style={[styles.buddyChip, { backgroundColor: colors.surfaceContainerHighest }]}
              >
                <Text style={[styles.buddyName, { color: colors.onSurface }]}>
                  @{fr.username}
                </Text>
                {mediaType === 'show' ? (
                  <Text style={[styles.buddyMeta, { color: colors.primary }]}>
                    {fr.episodes_seen} ep{fr.episodes_seen !== 1 ? 's' : ''}
                  </Text>
                ) : fr.watched ? (
                  <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                ) : null}
                {fr.is_favorited && <Ionicons name="heart" size={12} color="#F42442" />}
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <RecommendModal
        visible={showRecommend}
        onClose={() => setShowRecommend(false)}
        mediaType={mediaType}
        tmdbId={tmdbId}
        title={title}
        posterPath={posterPath}
      />

      <AddToSharedListModal
        visible={showAddList}
        onClose={() => setShowAddList(false)}
        mediaType={mediaType}
        tmdbId={tmdbId}
        title={title}
        posterPath={posterPath}
      />

      {mediaType === 'show' && (
        <StartShowClubModal
          visible={showClubModal}
          onClose={() => setShowClubModal(false)}
          tmdbId={tmdbId}
          title={title}
          posterPath={posterPath}
        />
      )}

      <OverlaySheet
        visible={showDiscussModal}
        onClose={() => setShowDiscussModal(false)}
        maxHeight="70%"
      >
        <Text style={[styles.buddiesTitle, { color: colors.onSurface, fontSize: 18, marginBottom: 4 }]}>
          Discuss "{title}"
        </Text>
        <Text style={{ color: colors.onSurfaceVariant, fontSize: 13, marginBottom: 12 }}>
          Pick a friend to open a private 1-on-1 chat.
        </Text>
        <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
          {friendsLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
          ) : acceptedFriends.length === 0 ? (
            <Text style={{ color: colors.onSurfaceVariant, paddingVertical: 16 }}>
              Add friends first from Profile → Friends to start a chat.
            </Text>
          ) : (
            acceptedFriends.map((f) => (
              <Pressable
                key={f.id}
                onPress={() => handleOpenDm(f.friend.id)}
                disabled={openDm.isPending}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 12,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: 'rgba(255,255,255,0.06)',
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.onSurface, fontSize: 15, fontWeight: '600' }}>
                    {f.friend.display_name || f.friend.username}
                  </Text>
                  <Text style={{ color: colors.onSurfaceVariant, fontSize: 12 }}>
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
})

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 20,
    gap: 12,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  actionText: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
  },
  buddiesCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  buddiesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buddiesTitle: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  buddyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  buddyName: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '600',
  },
  buddyMeta: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
  },
})
