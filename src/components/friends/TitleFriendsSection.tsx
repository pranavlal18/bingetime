import { memo, useState } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useTheme } from '@/contexts/ThemeContext'
import { useTitleFriendsActivity } from '@/lib/queries/friends'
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
  const [showRecommend, setShowRecommend] = useState(false)
  const [showAddList, setShowAddList] = useState(false)
  const [showClubModal, setShowClubModal] = useState(false)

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

        {mediaType === 'show' && (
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
